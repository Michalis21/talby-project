'use strict';
// Instant word definitions: "Define ephemeral", "What does ubiquitous mean?". Talby asks
// Wiktionary's free public API (only the word is sent) and answers in well under a second,
// without waiting for an AI. When Wiktionary has no entry or can't be reached, the person's
// own AI (on this PC or their free cloud) answers instead, and the reply says so.

const UA='Talby/1.0 (desktop assistant; librys2026@gmail.com)';
const TIMEOUT_MS=4000,MAX_SENSES=2,MAX_PARTS=3;
const WORD=/^[a-z][a-z'’-]{0,29}(?: [a-z][a-z'’-]{0,29}){0,2}$/i;
// Words that point at something on screen or in the conversation, not at a dictionary entry.
const VAGUE=/^(?:this|that|it|these|those|this word|that word|this error|that error|this message|that message|the word|a word|my|your|his|her|their|our)\b/i;

function parseDefineCommand(text){
  if(typeof text!=='string')return null;
  const t=text.trim().replace(/\s+/g,' ').replace(/[?!.;]+$/,'');
  const m=t.match(/^define(?: the word)? (.{1,95})$/i)
    ||t.match(/^what does(?: the word)? (.{1,95}) mean$/i)
    ||t.match(/^what(?:['’]s| is) the (?:meaning|definition) of(?: the word)? (.{1,95})$/i)
    ||t.match(/^(?:meaning|definition) of(?: the word)? (.{1,95})$/i)
    ||t.match(/^(?:look up|look) (.{1,95}) in the dictionary$/i)
    ||t.match(/^τι σημα[ιί]νει(?: η λ[εέ]ξη)? (.{1,95})$/i);
  if(!m)return null;
  const word=m[1].trim().replace(/^["“'‘]+|["”'’]+$/g,'').trim();
  // "What's the meaning of life?" is a question for a conversation, not a dictionary.
  if(!WORD.test(word)||VAGUE.test(word)||/^(?:life|it all|everything)$/i.test(word))return null;
  return {type:'define',word};
}

function validateDefineStep(step){
  if(!step||step.type!=='define')return null;
  if(Object.keys(step).some(k=>!['type','word'].includes(k))||typeof step.word!=='string'||!WORD.test(step.word.trim()))throw new Error('Name one word or a short phrase to define.');
  return {type:'define',word:step.word.trim()};
}

// Wiktionary definitions carry a little HTML (links, italics, citations). Talby shows plain
// text only: tags are removed until none are left, any stray angle bracket is dropped, and
// entities are decoded in one pass so "&amp;lt;" stays "&lt;" instead of becoming "<".
const ENTITIES={nbsp:' ',amp:'&',lt:'‹',gt:'›',quot:'"','#39':"'",'#039':"'",apos:"'"};
function plain(html){
  let text=String(html||'');
  for(let i=0;i<5;i++){const next=text.replace(/<[^<>]*>/g,' ');if(next===text)break;text=next;}
  return text.replace(/[<>]/g,'').replace(/&(nbsp|amp|lt|gt|quot|#0?39|apos);/g,(_,name)=>ENTITIES[name]).replace(/\s+/g,' ').replace(/ ([.,;:!?])/g,'$1').trim();
}

async function fetchEntry(word,{fetch:fetchFn,signal}){
  const url='https://en.wiktionary.org/api/rest_v1/page/definition/'+encodeURIComponent(word.replace(/ /g,'_'));
  const response=await fetchFn(url,{headers:{'User-Agent':UA,'Api-User-Agent':UA,Accept:'application/json'},redirect:'follow',
    signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(TIMEOUT_MS)])});
  if(response.status===404)return null;
  if(!response.ok)throw Object.assign(new Error('Wiktionary did not answer.'),{code:'offline'});
  const data=await response.json();
  const parts=(Array.isArray(data?.en)?data.en:[]).map(p=>({pos:plain(p.partOfSpeech).toLowerCase(),senses:(Array.isArray(p.definitions)?p.definitions:[]).map(d=>plain(d.definition)).filter(d=>d.length>1)})).filter(p=>p.pos&&p.senses.length);
  return parts.length?parts:null;
}

// The entry exactly as typed, then in lower case ("LOL", "Paris" and "ephemeral" all work).
async function lookUp(word,deps){
  const tries=[...new Set([word,word.toLowerCase(),word[0].toUpperCase()+word.slice(1).toLowerCase()])];
  for(const w of tries){const parts=await fetchEntry(w,deps);if(parts)return {word:w,parts};}
  return null;
}

function format({word,parts}){
  const lines=parts.slice(0,MAX_PARTS).map(p=>{const senses=p.senses.slice(0,MAX_SENSES);
    return `*${p.pos}*: `+(senses.length===1?senses[0]:senses.map((s,i)=>`${i+1}. ${s}`).join(' '));});
  return `**${word}**\n${lines.join('\n')}\n\nSource: Wiktionary (https://en.wiktionary.org/wiki/${encodeURIComponent(word.replace(/ /g,'_'))})`;
}

async function runDefine(action,{fetch:fetchFn,signal,ask}={}){
  const a=validateDefineStep(action);let found=null,offline=false;
  try{found=await lookUp(a.word,{fetch:fetchFn,signal});}catch(error){if(signal?.aborted)throw error;offline=true;}
  if(found)return {message:format(found),kind:'define',evidence:{state:'verified',method:'wiktionary'}};
  const why=offline?'Wiktionary couldn’t be reached':`Wiktionary has no English entry for “${a.word}”`;
  let answer=null;
  if(typeof ask==='function'){try{answer=await ask(`In two or three short sentences, define “${a.word}” in plain English and give one example sentence. If it is not a real word or phrase, say so.`,{signal});}catch(error){if(signal?.aborted)throw error;}}
  if(answer&&String(answer).trim())return {message:`${String(answer).trim()}\n\n(${why}, so your AI answered.)`,kind:'define',evidence:{state:'unchanged',method:'wiktionary'}};
  return {message:`${why}. Check the spelling${offline?' or the internet connection':''}, or turn on on-device AI or connect free AI to get an explanation.`,kind:'define',evidence:{state:'unchanged',method:'wiktionary'}};
}

module.exports={parseDefineCommand,validateDefineStep,runDefine,lookUp,format,plain};
