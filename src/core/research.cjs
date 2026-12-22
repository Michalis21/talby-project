'use strict';
const {stripHidden,quoteUntrusted,dataRule}=require('./untrusted.cjs');
// Research with sources: "Research the history of the euro", "Create a research brief on
// solar panels", "Check whether the Great Wall is visible from space". Talby gathers
// sources from Wikipedia's free public API, then has the person's own AI (on this PC or
// their free cloud) write a short brief that cites them as [1], [2]. With no AI available,
// it still returns the sources' own opening lines, cited. Only the topic is sent to
// Wikipedia, and only public source text plus the topic go to an AI; a topic that looks
// personal is never sent anywhere.
const {personalReason}=require('./free-eligibility.cjs');
const {checkCitations,figureNote}=require('./citations.cjs');

const UA='Talby/1.0 (desktop assistant; librys2026@gmail.com)';
const MAX_SOURCES=4,EXTRACT_CHARS=1100,REPORT_SOURCES=6,REPORT_CHARS=2200;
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
    if(!topic||/^(?:this|that|it|these|those|this (?:topic|subject|one)|that (?:topic|subject|one)|αυτο|αυτο το θεμα)$/i.test(topic)||mode!=='verify'&&/^(?:this|that|these|those) [a-z]+$/i.test(topic))return {type:'clarify',message:'What should I research? For example “Research the history of the euro”.'};
    // "Check if Spotify is open", "check if my battery is charging": questions about this PC, not research.
    if(mode==='verify'&&/\b(?:is|are) (?:still )?(?:open|running|installed|on|off|charging|plugged in|connected|muted|playing|done|finished|ready)$|\b(?:my|i|me|this pc|this computer)\b/i.test(topic))return null;
    // Wikipedia isn't news: today's events keep the honest "search the web" answer.
    if(/\b(?:latest|today'?s?|todays|news|current(?:ly)?|right now|this (?:week|month|morning)|recent(?:ly)?|breaking|σημερα|ειδησεις|τελευταια)\b/i.test(fold(topic)))return null;
    // "A report on my meeting" is the person's own material, not public research.
    if(mode==='report'&&/\b(?:my|our|we|us|me|i)\b/i.test(topic))return null;
    if(topic.length>160)return {type:'clarify',message:'Give me a shorter topic, up to about 20 words.'};
    return {type:'research',mode,topic};
  };
  return take(/^(?:(?:check|verify)(?: whether| if)|fact[- ]check(?: whether| if| that)?) (.+)$/,'verify')
    ||take(/^(?:create|make|write|give me|prepare|produce)(?: me)? an? (?:detailed |full |in-depth |long |proper )?(?:market |market research |research )report(?: with (?:evidence|sources|source links|citations))? (?:on|about|of|for) (.+)$/,'report')
    ||take(/^(?:create|make|write|give me|prepare)(?: me)? an? (?:detailed |full |in-depth |long |proper )?report with (?:sources|source links|citations) (?:on|about|of) (.+)$/,'report')
    ||take(/^(?:create|make|write|give me|prepare)(?: me)? an? (?:detailed |full |in-depth |long |proper )?report (?:on|about|of) (.+?) with (?:sources|source links|citations)$/,'report')
    ||take(/^(?:research|look into|analy[sz]e|investigate) (.+?),? and (?:then )?(?:create|make|write|prepare|produce|give me|put together) (?:me )?an? (?:detailed |full |in-depth |thorough |proper )?(?:research |market )?report(?: with (?:evidence|sources|source links|citations|references))?$/,'report')
    ||take(/^(?:what do (?:reliable )?sources say about|find (?:reliable )?sources (?:on|about|for)) (.+)$/,'brief')
    ||take(/^(?:research|look into|read up on)(?: this(?: topic| subject)?:)? (.+)$/,'brief')
    ||take(/^(?:create|make|write|give me|prepare)(?: me)? an? (?:short |quick |cited )?research (?:brief|summary)(?: with (?:source )?links)? (?:on|about|of) (.+)$/,'brief')
    ||take(/^(?:ερευνησε|ψαξε πηγες για|βρες πηγες για) (.+)$/,'brief')
    ||take(/^(?:ελεγξε αν|επιβεβαιωσε αν|ισχυει οτι) (.+)$/,'verify');
}
function validateResearchStep(step){
  if(!step||step.type!=='research')return null;
  if(!['brief','verify','report'].includes(step.mode)||typeof step.topic!=='string'||!step.topic.trim()||step.topic.length>160||/[\x00-\x1f]/.test(step.topic)||Object.keys(step).some(k=>!['type','mode','topic'].includes(k)))throw new Error('Give a research topic of up to 160 characters.');
  return {type:'research',mode:step.mode,topic:step.topic.trim()};
}

async function getJSON(fetchFn,url,signal){
  const response=await fetchFn(url,{headers:{'User-Agent':UA,'Api-User-Agent':UA,Accept:'application/json'},redirect:'error',signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(10000)])});
  if(!response.ok)throw Object.assign(new Error('Wikipedia did not answer. Check the internet connection and try again.'),{notStarted:true,code:'offline'});
  return response.json();
}
// Up to four Wikipedia articles for the topic, each with its opening section.
async function findSources(topic,{fetch:fetchFn,signal,greek=/[Ͱ-Ͽ]/.test(topic),limit=MAX_SOURCES,chars=EXTRACT_CHARS}){
  const host=`https://${greek?'el':'en'}.wikipedia.org/w/api.php`;
  const q=new URLSearchParams({action:'query',list:'search',srsearch:topic,srlimit:String(limit),srprop:'',format:'json',formatversion:'2'});
  // A search that failed on Wikipedia's side still answers 200, with an error or an empty list. That is not "no article":
  // it is asked once more, then the title search is tried, and only an answer without any error counts as nothing found.
  let failed=false,ids=[];
  const search=async()=>{const r=await getJSON(fetchFn,`${host}?${q}`,signal);failed=!Array.isArray(r?.query?.search);return failed?[]:r.query.search.map(x=>x.pageid).filter(Number.isInteger).slice(0,limit);};
  ids=await search();if(!ids.length)ids=await search();
  let titles=[];
  if(!ids.length){
    const o=new URLSearchParams({action:'opensearch',search:topic.replace(/^(?:the|an?) (?=\S)/i,''),limit:String(limit),namespace:'0',format:'json'});
    try{const r=await getJSON(fetchFn,`${host}?${o}`,signal);titles=(Array.isArray(r)&&Array.isArray(r[1])?r[1]:[]).filter(t=>typeof t==='string'&&t).slice(0,limit);}catch{signal?.throwIfAborted();failed=true;}
    if(!titles.length&&failed)throw Object.assign(new Error('Wikipedia’s search is not working right now. Try again in a minute.'),{notStarted:true,code:'offline'});
    if(!titles.length)return [];
  }
  const p=new URLSearchParams({action:'query',prop:'extracts|info',exintro:'1',explaintext:'1',inprop:'url',...(ids.length?{pageids:ids.join('|')}:{titles:titles.join('|')}),format:'json',formatversion:'2'});
  const pages=(await getJSON(fetchFn,`${host}?${p}`,signal))?.query?.pages||[];
  const byId=new Map(pages.map(page=>[page.pageid,page]));
  if(!ids.length)ids=titles.map(t=>pages.find(pg=>pg.title===t)?.pageid).filter(Number.isInteger);
  return ids.map(id=>byId.get(id)).filter(page=>page&&typeof page.extract==='string'&&page.extract.trim()&&/^https:\/\/(?:en|el)\.wikipedia\.org\//.test(page.fullurl||''))
    .map((page,i)=>({n:i+1,title:String(page.title).slice(0,200),url:page.fullurl,extract:page.extract.replace(/\s+/g,' ').trim().slice(0,chars)}));
}

function researchPrompt(a,sources){
  const list=quoteUntrusted(sources.map(s=>`[${s.n}] ${stripHidden(s.title)}\n${s.extract}`).join('\n\n'));
  const task=a.mode==='verify'
    ?`Check this claim against the sources: "${a.topic}". Start with one verdict word: Supported, Not supported, or Unclear. Then explain in 2 to 4 sentences.`
    :a.mode==='report'
      ?`Write a detailed research report on "${a.topic}" in Markdown, 300 to 600 words, with these sections: "## Overview", "## Key facts", "## Different views and open questions" (only if the sources show any), and "## Summary".`
      :`Write a short research brief on "${a.topic}": 4 to 7 sentences or bullet points covering the key facts.`;
  return `${task} Use only the numbered sources below and cite them like [1] or [2] after each fact. If the sources don't cover something, say so plainly. Don't add a source list; it is added for you. ${dataRule('sources')}\n\nSources:\n${list}`;
}
// On-device AI takes at most 8 KB per question, and every source sentence it reads costs time on a
// laptop processor. Sources are cut to the sentences that best match the topic (each keeps its opening
// sentence and its original order) until the whole prompt fits the budget, so the AI always gets the
// most relevant facts and starts writing sooner.
const PROMPT_BUDGET=5000;
const STOP=new Set(['the','a','an','of','and','or','in','on','for','to','is','are','about','with','what','how','market','history']);
function fitSources(a,sources,budget=PROMPT_BUDGET){
  if(Buffer.byteLength(researchPrompt(a,sources))<=budget)return sources;
  const words=fold(a.topic).split(/[^a-z0-9α-ω]+/).filter(w=>w.length>2&&!STOP.has(w));
  const split=t=>t.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)||[t];
  const ranked=sources.map(src=>split(src.extract).map((text,i)=>{const f=fold(text);const hits=words.filter(w=>f.includes(w)).length;return {text,i,score:i===0?1e6:hits*10-i*0.01};}));
  // Grow every source together, best sentences first, until the next sentence would not fit.
  const keep=ranked.map(list=>new Set(list.length?[0]:[]));const order=ranked.map(list=>[...list].sort((x,y)=>y.score-x.score).filter(x=>x.i!==0));
  const build=()=>sources.map((src,k)=>({...src,extract:ranked[k].filter(x=>keep[k].has(x.i)).map(x=>x.text.trim()).join(' ')}));
  let current=build();
  while(Buffer.byteLength(researchPrompt(a,current))>budget&&current.some(s=>s.extract.length>200)){
    // Even the opening sentences are too long: shorten the longest source.
    const k=current.reduce((m,s,i)=>s.extract.length>current[m].extract.length?i:m,0);current[k]={...current[k],extract:current[k].extract.slice(0,Math.floor(current[k].extract.length*0.8)).replace(/\s\S*$/,'')+'…'};
  }
  if(Buffer.byteLength(researchPrompt(a,current))>budget)return current;
  for(let progress=true;progress;){progress=false;
    for(let k=0;k<sources.length;k++){const next=order[k].find(x=>!keep[k].has(x.i));if(!next)continue;keep[k].add(next.i);const trial=build();
      if(Buffer.byteLength(researchPrompt(a,trial))<=budget){current=trial;progress=true;}else{keep[k].delete(next.i);order[k]=order[k].filter(x=>x!==next);progress=progress||order[k].some(x=>!keep[k].has(x.i));}}
  }
  return current;
}
const sourceList=sources=>'Sources:\n'+sources.map(s=>`[${s.n}] ${s.title} — ${s.url}`).join('\n');
const firstSentences=(text,max=2)=>(text.match(/[^.!?]+[.!?]+(?:\s|$)/g)||[text]).slice(0,max).join('').trim();

// deps: {fetch, ask(prompt, {signal})->string|null (null when no AI is available), signal}
async function runResearch(action,{fetch:fetchFn,ask,signal,saveReport,now=new Date()}={}){
  const a=validateResearchStep(action);
  const reason=personalReason(a.topic);
  if(reason)throw Object.assign(new Error('That looks personal, so Talby won’t send it to Wikipedia or an AI. Ask about a general topic instead.'),{notStarted:true,code:'personal'});
  const report=a.mode==='report';
  const sources=await findSources(a.topic,{fetch:fetchFn,signal,...(report?{limit:REPORT_SOURCES,chars:REPORT_CHARS}:{})});
  if(!sources.length)return {message:`Wikipedia has no article that matches “${a.topic}”. Try fewer or simpler words, or say “Search the web for ${a.topic}”.`,kind:'research',evidence:{state:'unchanged',method:'wikipedia-sources'}};
  signal?.throwIfAborted();
  let written=null;
  if(typeof ask==='function'){
    try{written=await ask(researchPrompt(a,fitSources(a,sources)),{signal});}catch(error){if(signal?.aborted)throw error;written=null;}
  }
  // Citations are checked before anyone reads them, and the sources follow the reader's order.
  const checked=typeof written==='string'?checkCitations(written,sources,{topic:a.topic}):null;
  const note=checked?figureNote(checked.figures):'';
  if(report)return saveResearchReport(a,checked?.sources||sources,checked&&checked.text+(note?`\n\n_${note}_`:''),{saveReport,now});
  if(checked)return {message:`${checked.text}${note?`\n\n${note}`:''}\n\n${sourceList(checked.sources)}`,kind:'research',evidence:{state:'verified',method:'wikipedia-sources'}};
  // No AI (or an answer without citations): the sources speak for themselves.
  const lead=a.mode==='verify'?`I couldn’t check “${a.topic}” with AI right now, so here is what the sources say:`:`Here is what the sources say about “${a.topic}”:`;
  const body=sources.map(s=>`• ${firstSentences(s.extract)} [${s.n}]`).join('\n');
  return {message:`${lead}\n${body}\n\n${sourceList(sources)}\n\nTurn on on-device AI or connect free AI for a written brief.`,kind:'research',evidence:{state:'verified',method:'wikipedia-sources'}};
}

// A report is a Markdown file: title, a dated note on where it came from, the AI's sections
// (or the sources' own opening lines without AI), and a linked source list.
const safeFileName=topic=>String(topic).replace(/[<>:"/\\|?*\u0000-\u001f]/g,' ').replace(/\s+/g,' ').replace(/^[\s.]+|[\s.]+$/g,'').slice(0,80).trim()||'Research report';
function reportMarkdown(a,sources,cited,now){
  const date=now.toISOString().slice(0,10);
  const title=a.topic.charAt(0).toUpperCase()+a.topic.slice(1);
  const body=cited
    ?cited.replace(/^#\s.*\n+/,'').trim()
    :'## What the sources say\n\n'+sources.map(s=>`- ${firstSentences(s.extract,3)} [${s.n}]`).join('\n')+'\n\n_Written without AI: these are the sources’ own opening lines. Turn on on-device AI or connect free AI for a full report._';
  return `# ${title}\n\n_Research report by Talby, ${date}. Built from ${sources.length} Wikipedia ${sources.length===1?'article':'articles'}; check important facts before relying on them._\n\n${body}\n\n## Sources\n\n${sources.map(s=>`${s.n}. [${s.title}](${s.url})`).join('\n')}\n`;
}
async function saveResearchReport(a,sources,cited,{saveReport,now}){
  const markdown=reportMarkdown(a,sources,cited,now);
  if(typeof saveReport!=='function')return {message:markdown,kind:'research',evidence:{state:'verified',method:'wikipedia-sources'}};
  const saved=await saveReport(safeFileName(a.topic)+'.md',markdown);
  const words=markdown.split(/\s+/).filter(Boolean).length;
  return {message:`Saved your report on “${a.topic}” to Documents › Talby reports › ${saved.name} (${words} words, ${sources.length} sources${cited?'':', without AI'}).\n\n${markdown}`,kind:'research',evidence:{state:'verified',method:'wikipedia-sources'}};
}

module.exports={fitSources,PROMPT_BUDGET,safeFileName,reportMarkdown,parseResearchCommand,validateResearchStep,findSources,researchPrompt,runResearch,UA};
