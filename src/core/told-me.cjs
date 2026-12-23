'use strict';
// "Remember I parked on level 3" … "Where's my car?" (CAT-A409). Things the person tells Talby about their own life, kept
// in their settings on this PC and answered at once in their own words, with when they said it. No AI reads them.
// Signature: it needs no "remember". "I put my passport in the top drawer" is enough, and the newest place replaces the old one.
const MAX=200,LONGEST=200,DAY=86400000;
const fold=v=>String(v||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const LEAD=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:can|could|would) you )?(?:please )?/i,END=/(?:,? (?:please|thanks|thank you|okay|ok))*[.!?]*$/i;
const SECRET=/\b(?:pass ?words?|pass ?codes?|passphrase|pin(?: code| number)?|cvv|cvc|(?:credit |debit |bank )?card (?:number|details)|iban|social security|ssn|recovery (?:key|code|phrase)s?|seed phrase|private key)\b/i;
const PLACE='(?:in|on|under|at|behind|inside|near|next to|by|with|beside|above|below|over|between|upstairs|downstairs|outside)';
const STATES=/\b(?:is|are|was|were|am|has|have|had|likes?|loves?|hates?|lives?|works?|called|starts?|ends?|costs?|needs?|takes?|expires?|goes|wants?|owes?|borrowed|lent|gave|parked|put|left|hid|keeps?|kept|stored|bought|paid|weighs?|wears?|prefers?|can't|cannot|doesn't|don't)\b|(?:i|he|she|it|we|they|you)'(?:m|re|s)\b|\w's (?:in|on|at|a|the|called|allergic|\d)/i;
// Said without "remember": only a place or a loan, which people say because they will look for it later.
const PLAIN=new RegExp(`^i(?:'ve| have)? (?:just )?(?:parked(?: (?:my|the) (?:car|bike|van|motorbike|scooter))?,? (?:${PLACE}|level|floor|row|spot|space) .+|(?:put|hid|stored|kept|placed|left) (?:my|the|our) (?!(?:job|wife|husband|girlfriend|boyfriend|partner|company|school|university|kids|foot|feet|trust|faith)\\b)[\\w' -]{2,40}? ${PLACE} .+|(?:lent|loaned) .{5,}|gave [\\w' -]{2,30}? (?:my|the|our) [\\w' -]{2,40})$`,'i');
const ago=(at,now)=>{const m=Math.floor((now-at)/60000),d=new Date(at),clock=require('./clock.cjs').clockTime(d);
  return m<2?'just now':m<60?`${m} minutes ago`:d.toDateString()===new Date(now).toDateString()?`today at ${clock}`:d.toDateString()===new Date(now-DAY).toDateString()?`yesterday at ${clock}`:`on ${d.toLocaleDateString('en-GB',{day:'numeric',month:'long',...(d.getFullYear()===new Date(now).getFullYear()?{}:{year:'numeric'})})}`;};
// "I parked my car" → "you parked your car".
const TO_YOU=[[/\bI['’]m\b/gi,'you’re'],[/\bI am\b/gi,'you are'],[/\bI was\b/gi,'you were'],[/\bI['’]ve\b/gi,'you’ve'],[/\bI['’]ll\b/gi,'you’ll'],[/\bI['’]d\b/gi,'you’d'],[/\bI\b/gi,'you'],[/\bmy\b/gi,'your'],[/\bmine\b/gi,'yours'],[/\bmyself\b/gi,'yourself'],[/\bme\b/gi,'you']];
const toYou=s=>TO_YOU.reduce((t,[re,to])=>t.replace(re,to),s).replace(/(\p{L})'(?=\p{L}|\s|$)/gu,'$1’');

const STOP=new Set("a an the is are was were am be been do does did have has had i my me mine we our us you your it its this that these those of to for and or so what whats what's when when's where where's wheres who who's which how whose there here again now right please tell remember know say said told about any some with in on at by from go going kind will would can could should put keep long much many name's".split(' '));
const IRREGULAR={left:'leave',lent:'lend',loaned:'lend',borrowed:'lend',borrow:'lend',gave:'give',hid:'hide',kept:'keep',parked:'park',parking:'park',keys:'key',bought:'buy',paid:'pay',mum:'mom',mother:'mom',dad:'father',fridge:'refrigerator'};
const stem=w=>{const x=w.replace(/'s$|'$/,'');if(IRREGULAR[x])return IRREGULAR[x];return x.length>4?x.replace(/(?:ies)$/,'y').replace(/(?:([^aeiou])\1)?(?:ing|ed)$/,'$1').replace(/([^s])s$/,'$1'):x.length>3?x.replace(/([^s])s$/,'$1'):x;};
const words=s=>fold(s).replace(/[^\p{L}\p{N}' -]+/gu,' ').split(/[\s-]+/).filter(Boolean);
const content=s=>words(s).filter(w=>!STOP.has(w)).map(stem);
const MEANS={park:['car','leave'],car:['park'],lend:['have','who'],hide:['leave'],store:['leave']};
const tokens=s=>{const t=new Set(content(s));for(const w of [...t])for(const also of MEANS[w]||[])t.add(also);return t;};
const placed=s=>new RegExp(`\\b(?:${PLACE}|level|floor|row|spot|street)\\b`,'i').test(s);
const timed=s=>/\d|\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(?:january|february|march|april|may|june|july|august|september|october|november|december|tomorrow|today|tonight|noon|midnight|morning|evening|week|month|christmas|easter)\b/i.test(s);

// What a new fact is about, so a later one about the same thing replaces it.
function about(fact){
  const s=fold(fact);let m;
  if(/\bparked\b|^my car(?:'s| is) (?:parked )?(?:in|on|at|near)\b/.test(s))return 'park';
  if((m=new RegExp(`^i(?:'ve| have)? (?:just )?(?:put|hid|stored|kept|placed|left) (?:my|the|our) (.+?) ${PLACE}\\b`).exec(s)))return 'at:'+content(m[1]).join(' ');
  if((m=new RegExp(`^(?:my|the|our) (.+?)(?: is| are|'s) ${PLACE}\\b`).exec(s)))return 'at:'+content(m[1]).join(' ');
  if((m=/^(.{2,60}?)(?: is| are) /.exec(s)))return 'is:'+content(m[1]).join(' ');
  return '';
}
const cleanFacts=v=>Array.isArray(v)?v.filter(f=>f&&typeof f==='object'&&typeof f.text==='string'&&f.text.trim()&&f.text.length<=LONGEST&&Number.isFinite(f.at)).slice(-MAX).map(f=>({text:f.text,at:f.at})):[];

const QUESTION=/^(?:where|when|who|what|which|how|whose|whats|wheres|did i|do i|have i|does|is my|are my)\b/;
// The facts a question asks for, the best and newest first.
function find(text,facts){
  const s=fold(text).replace(LEAD,'').replace(END,'').replace(/^(?:do you (?:remember|know)|(?:can you )?(?:tell|remind) me|i (?:can't|don't) remember|i forgot|what did i (?:say|tell you) about) /,(m)=>/about/.test(m)?'what my ':'');
  if(!QUESTION.test(s)||s.length>120)return [];
  const want=content(s);if(!want.length)return [];
  const personal=/\b(?:i|my|our|we|mine|me)\b/.test(s),where=/^where/.test(s),when=/^when\b|^what (?:day|date|time)\b/.test(s);
  const wanted=when?want.filter(w=>!['day','date','time'].includes(w)):want;if(!wanted.length)return [];
  return facts.filter(f=>{
    const has=tokens(f.text);if(!wanted.every(w=>has.has(w)))return false;
    if(where&&!placed(f.text)&&!/\b(?:lent|gave|loaned)\b/i.test(f.text)||when&&!timed(f.text))return false;
    // "What is a drill?" is not about the drill they lent. A question about somebody they named is.
    const names=(f.text.match(/\p{Lu}[\p{L}'’-]+/gu)||[]).map(n=>stem(fold(n)));
    return personal||where&&/\bthe\b/.test(s)||wanted.some(w=>names.includes(w)&&!STOP.has(w));
  }).sort((a,b)=>b.at-a.at);
}
// text: the words as said. → {op:'save'|'refuse'|'answer'|'unknown'|'forget'|'list', …} or null when it is about something else.
function parseTold(text,facts=[],{quiet=false}={}){
  const said=String(text||'').replace(/\s+/g,' ').trim().replace(LEAD,'').replace(END,'').trim(),s=fold(said);if(!s||said.length>LONGEST+40)return null;
  if(/^(?:what (?:did|have) i (?:tell|told|ask|asked) you(?: to remember)?|what (?:do|did) you remember(?: (?:about|for) me)?|what do you know about me|(?:show|list|read)(?: me)? (?:the things|what|everything) (?:i(?:'ve| have)? told you|you remember)(?: to remember| about me)?|what have i asked you to remember)$/.test(s))return {op:'list'};
  if(/^forget (?:everything|all(?: of)?(?: the things)?)(?: that)? (?:i(?:'ve| have)? (?:told you|asked you to remember)|you (?:remember|know) about me)(?: to remember)?$/.test(s))return {op:'forget',all:true,hits:facts};
  let m;
  if((m=/^(?:forget|stop remembering|you can forget) (?:about |that )?(.{3,120})$/.exec(s))){
    if(/^(?:it|that|this|about it)$/.test(m[1])||!facts.length&&!/^where i /.test(m[1]))return null;
    const want=content(m[1]),hits=want.length?facts.filter(f=>{const has=tokens(f.text);return want.every(w=>has.has(w));}):[];return hits.length?{op:'forget',hits}:/^where i /.test(m[1])?{op:'unknown',what:'forget'}:null;
  }
  m=/^(?:remember|don't forget|do not forget|keep in mind|bear in mind|never forget)(?: for me)?,?(?: that)? (.{4,})$/i.exec(said.replace(/[’‘]/g,"'"));
  const fact=(m?m[1]:PLAIN.test(s)?said.replace(/[’‘]/g,"'"):'').trim();
  if(fact&&!/^(?:to|when|how|what|where|who|if|this|the word|me)\b/i.test(fact)){
    if(SECRET.test(fact)||(fact.replace(/[ -]/g,'').match(/\d{12,}/)))return m?{op:'refuse'}:null;
    if(m&&!STATES.test(fact)||fact.length>LONGEST||quiet&&!m)return null;
    return {op:'save',text:fact.charAt(0).toUpperCase()+fact.slice(1)};
  }
  const hits=find(said,facts);if(hits.length)return {op:'answer',hits};
  // Something only they could know, and they never said it: better than a guess.
  if(/^where (?:did|have) i (?:park(?:ed)?|leave|left|put|hide|hid|store[d]?)(?: (?:my|the) [\w' -]{2,40})?$/.test(s))return {op:'unknown',what:/park/.test(s)?'park':(/ (?:my|the) ([\w' -]{2,40})$/.exec(s)||[])[1]||''};
  return null;
}
function save(facts,text,now=Date.now()){
  const key=about(text),old=facts.filter(f=>fold(f.text)===fold(text)||key&&about(f.text)===key),kept=facts.filter(f=>!old.includes(f));
  return {facts:[...kept,{text,at:now}].slice(-MAX),old};
}
const line=(f,now)=>`${toYou(f.text).replace(/^./,c=>c.toUpperCase()).replace(/[.!]$/,'')}`;
function savedMessage(text,old){
  const s=fold(text),again=/\bparked\b/.test(s)?'Where did I park?':(m=>m?`Where ${/s$/.test(m[1])&&!/ss$/.test(m[1])?'are':'is'} my ${m[1]}?`:'')(new RegExp(`^i(?:'ve| have)? (?:just )?(?:put|hid|stored|kept|placed|left) (?:my|the|our) (.+?) ${PLACE}\\b`).exec(s));
  const before=old.find(f=>fold(f.text)!==s);
  return `Got it: ${toYou(text).replace(/^(?:You|Your|The|Our|We|There)\b/,w=>w.toLowerCase()).replace(/[.!]$/,'')}.${before?` That replaces “${toYou(before.text).slice(0,80)}”.`:''} ${again?`Ask me “${again}”`:'I’ll keep it on this PC. Ask me any time.'}${again?' when you need it.':''}`;
}
function answerMessage(hits,now=Date.now()){
  const [first,...rest]=hits;
  return `${line(first,now)}. You told me ${ago(first.at,now)}.${rest.length?` Also: ${rest.slice(0,2).map(f=>line(f,now)).join('. ')}.`:''}`;
}
function listMessage(facts,now=Date.now()){
  if(!facts.length)return 'Nothing yet. Tell me things like “Remember I parked on level 3” or “I put my passport in the top drawer”, and ask me later.';
  const all=[...facts].reverse();return `You told me:\n${all.slice(0,12).map((f,i)=>`${i+1}. ${line(f,now)} (${ago(f.at,now)})`).join('\n')}${all.length>12?`\nand ${all.length-12} more.`:''}\nIt’s all on this PC. Say “Forget where I parked” to remove one.`;
}
const REFUSED='I’d rather not keep that. Passwords, PINs and card numbers belong in a password manager, where they’re locked away.';
const unknownMessage=what=>what==='forget'?'There’s nothing saved about that, so there’s nothing to forget.':what==='park'?'You haven’t told me. Next time say “I parked on level 3” and I’ll know.':`You haven’t told me${what?` about the ${what}`:''}. Next time say where you put it, like “I put my passport in the top drawer”.`;
// Requests that read as something else but may ask for a thing they told Talby: "Where is my passport?" also looks like a file search.
const mayAnswer=i=>['ai','blocked','clarify','files','search'].includes(i?.type)||i?.type==='help'&&i.topic==='bookmark-find';
const maySave=i=>['ai','blocked','clarify'].includes(i?.type)||i?.type==='help'&&i.topic==='bookmark-find';
module.exports={mayAnswer,maySave,parseTold,save,cleanFacts,savedMessage,answerMessage,listMessage,unknownMessage,REFUSED,toYou,about,MAX};
