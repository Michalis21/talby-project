'use strict';
// Research with sources: "Research the history of the euro", "Create a research brief on
// solar panels", "Check whether the Great Wall is visible from space". Talby gathers
// sources from Wikipedia's free public API, then has the person's own AI (on this PC or
// their free cloud) write a short brief that cites them as [1], [2]. With no AI available,
// it still returns the sources' own opening lines, cited. Only the topic is sent to
// Wikipedia, and only public source text plus the topic go to an AI; a topic that looks
// personal is never sent anywhere.
const {personalReason}=require('./free-eligibility.cjs');

const UA='Talby/1.0 (desktop assistant; librys2026@gmail.com)';
const MAX_SOURCES=4,EXTRACT_CHARS=1100;
const fold=t=>String(t).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();

// Input is accent-free lower case; raw keeps the person's casing for the topic.
function parseResearchCommand(s,raw=s){
  if(typeof s!=='string')return null;
  const t=s.replace(/[.!?;]+$/,'').replace(/\s+/g,' ').trim();
  const take=(re,mode)=>{const m=t.match(re);if(!m)return null;
    // Recover the original casing of the topic from the raw text when it lines up.
    const plain=String(raw).replace(/[.!?;]+$/,'').replace(/\s+/g,' ').trim();
    let topic=m[m.length-1].trim();const at=fold(plain).lastIndexOf(topic);if(at>=0&&fold(plain).length===plain.length)topic=plain.slice(at,at+topic.length);
    topic=topic.replace(/^(?:the topic of|about|on|into)\s+/i,'').replace(/\s+(?:with|using) (?:several |multiple )?(?:reliable )?sources(?: and links)?$/i,'').replace(/\s+for me$/i,'').trim();
    if(mode==='verify'&&/^(?:this|that|the) (?:statement|claim|fact|sentence)\b/i.test(topic))return {type:'clarify',message:'Which claim should I check? Say “Check whether” and then the claim, for example “Check whether bats are blind”.'};
    if(!topic||/^(?:this|that|it|this (?:topic|subject|one)|that (?:topic|subject|one)|αυτο|αυτο το θεμα)$/i.test(topic))return {type:'clarify',message:'What should I research? For example “Research the history of the euro”.'};
    // "Check if Spotify is open", "check if my battery is charging": questions about this PC, not research.
    if(mode==='verify'&&/\b(?:is|are) (?:still )?(?:open|running|installed|on|off|charging|plugged in|connected|muted|playing|done|finished|ready)$|\b(?:my|i|me|this pc|this computer)\b/i.test(topic))return null;
    // Wikipedia isn't news: today's events keep the honest "search the web" answer.
    if(/\b(?:latest|today'?s?|todays|news|current(?:ly)?|right now|this (?:week|month|morning)|recent(?:ly)?|breaking|σημερα|ειδησεις|τελευταια)\b/i.test(fold(topic)))return null;
    if(topic.length>160)return {type:'clarify',message:'Give me a shorter topic, up to about 20 words.'};
    return {type:'research',mode,topic};
  };
  return take(/^(?:(?:check|verify)(?: whether| if)|fact[- ]check(?: whether| if| that)?) (.+)$/,'verify')
    ||take(/^(?:what do (?:reliable )?sources say about|find (?:reliable )?sources (?:on|about|for)) (.+)$/,'brief')
    ||take(/^(?:research|look into|read up on)(?: this(?: topic| subject)?:)? (.+)$/,'brief')
    ||take(/^(?:create|make|write|give me|prepare)(?: me)? an? (?:short |quick |cited )?research (?:brief|summary|report)(?: with (?:source )?links)? (?:on|about|of) (.+)$/,'brief')
    ||take(/^(?:ερευνησε|ψαξε πηγες για|βρες πηγες για) (.+)$/,'brief')
    ||take(/^(?:ελεγξε αν|επιβεβαιωσε αν|ισχυει οτι) (.+)$/,'verify');
}
function validateResearchStep(step){
  if(!step||step.type!=='research')return null;
  if(!['brief','verify'].includes(step.mode)||typeof step.topic!=='string'||!step.topic.trim()||step.topic.length>160||/[\x00-\x1f]/.test(step.topic)||Object.keys(step).some(k=>!['type','mode','topic'].includes(k)))throw new Error('Give a research topic of up to 160 characters.');
  return {type:'research',mode:step.mode,topic:step.topic.trim()};
}

async function getJSON(fetchFn,url,signal){
  const response=await fetchFn(url,{headers:{'User-Agent':UA,'Api-User-Agent':UA,Accept:'application/json'},redirect:'error',signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(10000)])});
  if(!response.ok)throw Object.assign(new Error('Wikipedia did not answer. Check the internet connection and try again.'),{notStarted:true,code:'offline'});
  return response.json();
}
// Up to four Wikipedia articles for the topic, each with its opening section.
async function findSources(topic,{fetch:fetchFn,signal,greek=/[Ͱ-Ͽ]/.test(topic)}){
  const host=`https://${greek?'el':'en'}.wikipedia.org/w/api.php`;
  const q=new URLSearchParams({action:'query',list:'search',srsearch:topic,srlimit:String(MAX_SOURCES),srprop:'',format:'json',formatversion:'2'});
  const found=(await getJSON(fetchFn,`${host}?${q}`,signal))?.query?.search||[];
  const ids=found.map(r=>r.pageid).filter(Number.isInteger).slice(0,MAX_SOURCES);
  if(!ids.length)return [];
  const p=new URLSearchParams({action:'query',prop:'extracts|info',exintro:'1',explaintext:'1',inprop:'url',pageids:ids.join('|'),format:'json',formatversion:'2'});
  const pages=(await getJSON(fetchFn,`${host}?${p}`,signal))?.query?.pages||[];
  const byId=new Map(pages.map(page=>[page.pageid,page]));
  return ids.map(id=>byId.get(id)).filter(page=>page&&typeof page.extract==='string'&&page.extract.trim()&&/^https:\/\/(?:en|el)\.wikipedia\.org\//.test(page.fullurl||''))
    .map((page,i)=>({n:i+1,title:String(page.title).slice(0,200),url:page.fullurl,extract:page.extract.replace(/\s+/g,' ').trim().slice(0,EXTRACT_CHARS)}));
}

function researchPrompt(a,sources){
  const list=sources.map(s=>`[${s.n}] ${s.title}\n${s.extract}`).join('\n\n');
  const task=a.mode==='verify'
    ?`Check this claim against the sources: "${a.topic}". Start with one verdict word: Supported, Not supported, or Unclear. Then explain in 2 to 4 sentences.`
    :`Write a short research brief on "${a.topic}": 4 to 7 sentences or bullet points covering the key facts.`;
  return `${task} Use only the numbered sources below and cite them like [1] or [2] after each fact. If the sources don't cover something, say so plainly. Don't add a source list; it is added for you.\n\nSources:\n${list}`;
}
const sourceList=sources=>'Sources:\n'+sources.map(s=>`[${s.n}] ${s.title} — ${s.url}`).join('\n');
const firstSentences=(text,max=2)=>(text.match(/[^.!?]+[.!?]+(?:\s|$)/g)||[text]).slice(0,max).join('').trim();

// deps: {fetch, ask(prompt, {signal})->string|null (null when no AI is available), signal}
async function runResearch(action,{fetch:fetchFn,ask,signal}={}){
  const a=validateResearchStep(action);
  const reason=personalReason(a.topic);
  if(reason)throw Object.assign(new Error('That looks personal, so Talby won’t send it to Wikipedia or an AI. Ask about a general topic instead.'),{notStarted:true,code:'personal'});
  const sources=await findSources(a.topic,{fetch:fetchFn,signal});
  if(!sources.length)return {message:`Wikipedia has no article that matches “${a.topic}”. Try fewer or simpler words, or say “Search the web for ${a.topic}”.`,kind:'research',evidence:{state:'unchanged',method:'wikipedia-sources'}};
  signal?.throwIfAborted();
  let written=null;
  if(typeof ask==='function'){
    try{written=await ask(researchPrompt(a,sources),{signal});}catch(error){if(signal?.aborted)throw error;written=null;}
  }
  const cited=typeof written==='string'&&/\[\d\]/.test(written)?written.trim():null;
  if(cited)return {message:`${cited}\n\n${sourceList(sources)}`,kind:'research',evidence:{state:'verified',method:'wikipedia-sources'}};
  // No AI (or an answer without citations): the sources speak for themselves.
  const lead=a.mode==='verify'?`I couldn’t check “${a.topic}” with AI right now, so here is what the sources say:`:`Here is what the sources say about “${a.topic}”:`;
  const body=sources.map(s=>`• ${firstSentences(s.extract)} [${s.n}]`).join('\n');
  return {message:`${lead}\n${body}\n\n${sourceList(sources)}\n\nTurn on on-device AI or connect free AI for a written brief.`,kind:'research',evidence:{state:'verified',method:'wikipedia-sources'}};
}

module.exports={parseResearchCommand,validateResearchStep,findSources,researchPrompt,runResearch,UA};
