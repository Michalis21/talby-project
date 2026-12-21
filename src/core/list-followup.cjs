'use strict';
// "Just the first one" (CAT-A313; engine brief scenario C): after Talby read out a list, a narrowing request is answered
// from that SAME list on the PC, instantly and without the AI, and it says which item it picked so a wrong guess is obvious.
// Signature: it quotes the item number back ("Item 2 of 5") so you can hear whether it understood you.
const ORD={first:1,'1st':1,one:1,second:2,'2nd':2,two:2,third:3,'3rd':3,three:3,fourth:4,'4th':4,four:4,fifth:5,'5th':5,five:5,sixth:6,seventh:7,eighth:8,ninth:9,tenth:10};
const fold=t=>String(t||'').replace(/[’‘]/g,"'").replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim().toLowerCase().replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/,'').replace(/^(?:please|and|ok|okay|so)[, ]+/,'').replace(/\s+please$/,'');
function parseListFollowup(text){
  const t=fold(text);
  let m=t.match(/^(?:just|only|read|tell me|give me|show me|say)?\s*(?:me )?(?:just |only )?(?:the )?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|1st|2nd|3rd|4th|5th)(?: one| item| option| result| thing)?(?: only)?$/);
  if(m)return {which:m[1]==='last'?'last':ORD[m[1]]};
  m=t.match(/^(?:just|only|read|give me|show me)?\s*(?:the )?(?:item|number|option|result) (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)(?: only)?$/);
  if(m)return {which:/^\d/.test(m[1])?+m[1]:ORD[m[1]]};
  m=t.match(/^(?:just|only|read|give me|show me)?\s*(?:the )?(?:first|top) (\d{1,2}|two|three|four|five)(?: ones| items| options| results)?(?: only)?$/);
  if(m)return {top:/^\d/.test(m[1])?+m[1]:ORD[m[1]]};
  if(/^(?:just |only )?(?:the )?(?:last|final) (?:one|item|option|result)$/.test(t))return {which:'last'};
  return null;
}
// Items of the last assistant answer that is a list: "1. x", "1) x", "- x", "• x", or one item per short line (3+ lines).
function listItems(answer){
  const lines=String(answer||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  const bullet=lines.map(l=>{const m=l.match(/^(?:\d{1,2}[.)]|[-*•])\s+(.+)$/);return m?m[1].trim():null;});
  const items=bullet.filter(Boolean);
  return items.length>=2&&items.length>=lines.length-2?items:[];
}
function answerFollowup(request,answer){
  const items=listItems(answer);if(!items.length)return null;
  const n=items.length;
  if(request.top){const k=Math.min(request.top,n);return {message:`The first ${k}:\n${items.slice(0,k).map((x,i)=>`${i+1}. ${x}`).join('\n')}`,items:k};}
  const idx=request.which==='last'?n:request.which;
  if(!idx||idx<1||idx>n)return {message:`There are only ${n} items in that list, so there is no number ${idx}.`,items:0};
  return {message:`Item ${idx} of ${n}: ${items[idx-1]}`,items:1};
}
// Last assistant answer in the conversation that is a list.
function lastListAnswer(messages){
  for(const m of [...(messages||[])].reverse()){if(m&&m.role==='assistant'&&typeof m.text==='string'&&m.status!=='streaming'){return listItems(m.text).length?m.text:null;}}
  return null;
}

// "Repeat the last part", "say the first sentence again", "what was the last thing you said": quoted from the last answer, on the PC.
const sentences=text=>String(text||'').replace(/\s+/g,' ').trim().split(/(?<=[.!?])\s+(?=[A-Z0-9“"'(])/).map(x=>x.trim()).filter(Boolean);
function parsePartFollowup(text){
  const t=fold(text).replace(/\s+again$/,'').replace(/^(?:can you |could you )/,'');
  let m=t.match(/^(?:repeat|say|read|tell me|give me|what (?:was|were)|what's|what is)(?: me)? (?:just )?(?:the )?(last|first|final) (part|sentence|bit|thing you said|line)(?: again)?(?: you said)?$/);
  if(m)return {part:m[1]==='first'?'first':'last',unit:m[2]==='sentence'||m[2]==='line'?'sentence':'part'};
  m=t.match(/^(?:repeat|say|read) (?:just )?(?:the )?(?:last|final) (two|three|2|3) (?:sentences|parts|lines)$/);
  if(m)return {part:'last',count:/^\d/.test(m[1])?+m[1]:({two:2,three:3})[m[1]]};
  return null;
}
function answerPart(request,answer){
  const parts=sentences(answer);if(parts.length<2)return null;
  const n=request.count||1;
  const pick=request.part==='first'?parts.slice(0,n):parts.slice(-n);
  return {message:pick.join(' ')};
}
// The last finished assistant answer (list or prose).
function lastAnswer(messages){
  for(const m of [...(messages||[])].reverse()){if(m&&m.role==='assistant'&&typeof m.text==='string'&&m.status!=='streaming'&&m.kind!=='repeat')return m.text;}
  return null;
}
module.exports={parseListFollowup,listItems,answerFollowup,lastListAnswer,parsePartFollowup,answerPart,lastAnswer,sentences};
