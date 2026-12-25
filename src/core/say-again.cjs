'use strict';
// When something was missed (CAT-A394). “What?”, “Sorry?” and “I didn’t catch that” get the same answer again, a little
// slower, as a person would say it, and slower still if it is asked twice. “Say it slower” does it once and leaves the
// saved speed alone. “Spell that” spells the word that was hard, and “What did I just ask?” answers from the chat.
const fold=v=>String(v||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’‘`]/g,"'").replace(/\s+/g,' ').trim();
const SLOW='(?:slower|slowly|slow|more slowly|(?:a (?:bit|little) )(?:slower|more slowly)|at a slower (?:pace|speed)|in a slower voice)',FAST='(?:(?:a (?:bit|little) )?(?:faster|quicker|more quickly)|quickly)';
const THAT='(?:it|that|this|the (?:last )?(?:answer|reply|part|bit)|your (?:last )?answer|everything)';
const SAY=`(?:(?:say|repeat|read|tell me)(?: ${THAT})?(?: back)?(?: to me)?(?: again| once more| one more time)?|again|once more|one more time|the same)(?:,? but)?`;
const paced=how=>new RegExp(`^${SAY},? ${how}(?: again| this time)?$`);
const SLOWER=paced(SLOW),FASTER=paced(FAST);
const MISSED=/^(?:(?:i(?:'m| am) )?sorry,? )?(?:i )?(?:(?:didn't|did not|couldn't|could not) (?:quite |really )?(?:catch|hear|get)(?: (?:that|it|you|what you said|the last (?:part|bit)))?|what was that(?: again)?|what did you (?:just )?say(?: again)?|say (?:that |it )?(?:again|what)|come again|pardon(?: me)?|(?:can|could) you (?:repeat|say) (?:that|it)(?: again)?|tell me again|what (?:is|was|'s) (?:it|that) again|(?:what(?:'s| is| was) )the last thing you said|what were you saying)$/;
function parseSayAgain(text){
  const raw=fold(text).replace(/^(?:hey |ok |okay )?talby[,!]?\s+/,'').replace(/^(?:please|(?:can|could|would|will) you(?: please)?) /,'').replace(/,? please(?=[?.!]*$)/,'');
  const asked=/\?[?!. ]*$/.test(raw),t=raw.replace(/[?.!…\s]+$/,'');
  if(!t||t.length>70)return null;
  if(SLOWER.test(t)||t==='slower')return {type:'speak',op:'read',pace:'slower'};
  if(FASTER.test(t))return {type:'speak',op:'read',pace:'faster'};
  // About how Talby always talks, not about one answer.
  if(/^(?:you(?:'re| are)? (?:talk(?:ing)?|speak(?:ing)?|go(?:ing)?|read(?:ing)?)? ?(?:way |much |a bit |a little )?too (?:fast|quick(?:ly)?)|(?:please )?slow down(?: a (?:bit|little))?|(?:don't|do not) (?:talk|speak) so fast)$/.test(t))return {type:'speak',op:'rate',change:'slower'};
  if(/^(?:you(?:'re| are)? (?:talk(?:ing)?|speak(?:ing)?|go(?:ing)?|read(?:ing)?)? ?(?:way |much |a bit |a little )?too slow(?:ly)?|(?:talk|speak) (?:a bit |a little )?quicker)$/.test(t))return {type:'speak',op:'rate',change:'faster'};
  // “Sorry” alone is an apology; “Sorry?” is a question. The recognizer writes the question mark.
  if(asked&&/^(?:sorry|what|huh|hm+|eh|excuse me|say what)$/.test(t)||/^(?:huh|say what)$/.test(t)||MISSED.test(t))return {type:'repeat'};
  if(/^(?:spell (?:that|it)(?: out)?(?: for me)?|how (?:do (?:you|i) spell (?:that|it)|(?:is|'s) (?:that|it) (?:spelled|spelt|written))|how's (?:that|it) (?:spelled|spelt))$/.test(t))return {type:'help',topic:'spell-that'};
  if(/^(?:check that(?: answer)?|double[- ]check (?:that|that answer)|are you sure(?: about that)?|is that (?:really )?(?:right|true|correct)|(?:get (?:me )?)?a second opinion|second opinion)$/.test(t))return {type:'help',topic:'check-that'};
  if(/^(?:what (?:did i (?:just |last )?(?:ask|say to) ?(?:you|talby)?(?: (?:just now|again|last))?|was (?:the last thing i (?:asked|said)(?: (?:you|to you))?|my (?:last )?(?:question|request)(?: again)?|i asking(?: (?:you|about))?))|repeat (?:what i (?:just )?(?:asked|said)|my (?:last )?(?:question|request)))$/.test(t))return {type:'help',topic:'my-question'};
  return null;
}
const PACE=Object.freeze({slower:.8,faster:1.25}),AGAIN=[.85,.7],AGAIN_MS=90000;
const between=(v,lo=.5,hi=2)=>Math.min(hi,Math.max(lo,Math.round(v*100)/100));
const pacedRate=(rate,pace)=>between((Number(rate)||1)*(PACE[pace]||1));
// How fast the same words are said again: a little slower, then slower once more when it is asked straight away.
class Again{
  constructor(){this.times=0;this.at=-Infinity;}
  rate(base,now=Date.now()){this.times=now-this.at<AGAIN_MS?this.times+1:0;this.at=now;return between((Number(base)||1)*AGAIN[Math.min(this.times,AGAIN.length-1)]);}
  reset(){this.at=-Infinity;}
}
// The word in an answer a person is likely to want spelled: a quoted one, a whole short answer, or its only name.
const letters=w=>/^[\p{L}][\p{L}' -]{0,39}$/u.test(w);
function hardWord(answer){
  const text=String(answer||'').replace(/[*_`#]/g,'').trim();if(!text)return null;
  const quoted=[...text.matchAll(/[“"]([^”"]{2,40})[”"]/g)].map(m=>m[1].trim()).filter(letters);
  if(new Set(quoted).size===1)return quoted[0];
  const short=text.replace(/[.!?]+$/,'');if(letters(short)&&short.split(/\s+/).length<=3)return short;
  // Names inside the sentence. The first word of a sentence is capital anyway, so it doesn't count.
  const names=new Set();for(const m of text.matchAll(/(?<=[\p{Ll}\d,;:)] )\p{Lu}[\p{L}'-]+(?: \p{Lu}[\p{L}'-]+)*/gu))if(letters(m[0]))names.add(m[0]);
  return names.size===1?[...names][0]:null;
}
const spelled=word=>word.split(/\s+/).map(w=>[...w].filter(c=>/\p{L}/u.test(c)).join('-').toUpperCase()).join(', ');
function spellMessage(answer){
  const word=hardWord(answer);
  return word?`${spelled(word)} (${word}).`:answer?'Which word? Say “Spell” and the word, for example “Spell necessary”.':'There’s nothing to spell yet. Say “Spell” and a word.';
}
// messages: the chat up to and including this question.
function myQuestion(messages,now=Date.now()){
  const mine=(Array.isArray(messages)?messages:[]).filter(m=>m?.role==='user'&&typeof m.text==='string'&&m.text.trim()).slice(0,-1).reverse().find(m=>parseSayAgain(m.text)?.topic!=='my-question');
  if(!mine)return 'You haven’t asked me anything else in this chat yet.';
  const min=Math.floor((now-(Number(mine.time)||now))/60000),when=min<1?'just now':min<60?`${min} min ago`:min<1440?`${Math.round(min/60)} h ago`:`${Math.round(min/1440)} d ago`;
  const said=mine.text.trim().replace(/\s+/g,' ');return `You asked “${said.length>200?said.slice(0,199)+'…':said}”, ${when}.`;
}
module.exports={parseSayAgain,pacedRate,Again,hardWord,spellMessage,myQuestion};
