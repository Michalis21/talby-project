'use strict';
const {rx}=require('./rx.cjs');
// Multi-step research into a file, in one request: "Research Notion, Obsidian and Evernote, compare
// them, and prepare the final information in a document", "Research the competitors of Notion,
// analyze the note-taking market, and prepare the presentation as separate workstreams".
// Talby splits the request into workstreams, reads public sources for all of them at the same time,
// has the person's own AI (on this PC or their free cloud) write one cited file, then saves it as a
// real Word, PowerPoint or Excel file and reads it back. Each step is reported as it finishes.
const {findSources}=require('./research.cjs');
const {personalReason}=require('./free-eligibility.cjs');

const MAX_STREAMS=4,SOURCES_PER_STREAM=3,SOURCE_CHARS=900;
const FORMAT_NAME={docx:'Word document',pptx:'PowerPoint presentation',xlsx:'Excel spreadsheet'};
const RESEARCH_VERB=/^(?:research|look into|investigate|analy[sz]e|study|compare|evaluate|explore|find out about|read up on)\s+(.+)$/i;
const DELIVER_VERB=/^(?:prepare|create|make|write|put|turn|build|produce|draft|compile|summari[sz]e|present|deliver|save)\b/i;
const VAGUE=/^(?:them|these|those|this|that|it|the (?:options|results|findings|information|data|competitors|market|products|companies|choices|alternatives)|these (?:options|products|companies|choices|alternatives|tools|apps)|those (?:options|products|companies)|all of them|everything)$/i;
const PARALLEL=/\s*,?\s*(?:as (?:separate|parallel|independent) (?:workstreams|streams|tasks|tracks)|in parallel|at the same time|simultaneously|separately)$/i;

function formatOf(clause){
  if(/\b(?:presentation|slides?|slide ?deck|deck|powerpoint|pptx)\b/i.test(clause))return 'pptx';
  if(/\b(?:spreadsheet|excel|xlsx|workbook|table)\b/i.test(clause))return 'xlsx';
  if(/\b(?:document|doc|docx|word|report|brief|memo|summary|file|write-?up)\b/i.test(clause))return 'docx';
  return null;
}
// "Notion, Obsidian and Evernote", "Notion vs Obsidian", "Notion or Obsidian" → names; one topic → [topic].
function splitItems(topic){
  const t=topic.replace(/^(?:the (?:options|products|tools|apps|companies) )?(?:between |of )?/i,'').trim();
  const parts=t.split(/\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or|vs\.?|versus)\s+/i).map(p=>p.trim()).filter(Boolean);
  return parts.length>=2&&parts.length<=MAX_STREAMS&&parts.every(p=>p.split(/\s+/).length<=5)?parts:[t];
}
const clean=t=>t.replace(/^(?:the topic of|about|on|into)\s+/i,'').replace(/\s+(?:for me|online|on the web|using (?:several |multiple )?(?:reliable )?sources)$/i,'').trim();

// Greek requests ("Ερεύνησε το Notion και το Obsidian, σύγκρινέ τα και φτιάξε ένα έγγραφο") read as English; names stay as written.
const GREEK=[[/(?:^|\s)(?:ερευνησε|ψαξε)(?=\s)/g,' research'],[/(?:^|\s)συγκρινε(?: τα| τους| τις)?(?=\s|,|$)/g,' compare them'],[/(?:^|\s)αναλυσε(?=\s)/g,' analyze'],
  [/(?:^|\s)(?:φτιαξε|ετοιμασε|γραψε|δημιουργησε)(?: μου)?(?=\s)/g,' prepare'],[/(?:^|\s)υπολογιστικο φυλλο(?=\s|$)/g,' spreadsheet'],[/(?:^|\s)εγγραφο(?: word)?(?=\s|$)/g,' document'],[/(?:^|\s)παρουσιαση(?=\s|$)/g,' presentation'],
  [/(?:^|\s)(?:τον|την|τη|το|τα|τους|τις|ενα|μια|ενας)(?=\s)/g,''],[/(?:^|\s)και(?=\s)/g,' and'],[/(?:^|\s)(?:ξεχωριστα|παραλληλα)$/g,' in parallel']];
function greekToEnglish(text){
  if(!/[\u0370-\u03ff]/.test(text))return text;
  let t=' '+text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  // Keep the casing of Latin names ("Notion") from the original.
  for(const [re,to] of GREEK)t=t.replace(re,to);
  return t.replace(/\s+/g,' ').trim().replace(/[a-z][a-z0-9.+-]*/g,w=>{const m=rx(`\\b${w.replace(/[\\^$.*+?()[\]{}|-]/g,'\\$&')}\\b`,'i').exec(text);return m&&!/^(?:research|compare|them|analyze|prepare|spreadsheet|document|presentation|and|in|parallel)$/.test(w)?m[0]:w;});
}
function parseWorkstreams(text){
  if(typeof text!=='string')return null;
  let s=greekToEnglish(text.replace(/\s+/g,' ').trim().replace(/[.!?;]+$/,'')).replace(/^(?:please |can you |could you )/i,'');
  if(s.length>400)return null;
  // Voice shortcut for an explicit multi-topic deliverable. Existing validation
  // and permission checks still decide whether the research can run.
  const agent=s.match(/^(?:talby[, ]+)?research agent[:,]?\s+(compare|research) (.+?) (?:in|as|into) (?:a |an )?(document|spreadsheet|presentation|slide deck|report|brief)$/i);
  if(agent)s=agent[1]+' '+agent[2]+', and prepare a '+agent[3]+' in parallel';
  const parallel=PARALLEL.test(s);s=s.replace(PARALLEL,'');
  // Clauses: "A, B, and C" or "A and then C", where each clause starts with its own verb.
  const verbs='(?:research|look into|investigate|analy[sz]e|study|compare|evaluate|explore|find out about|read up on|prepare|create|make|write|put|turn|build|produce|draft|compile|summari[sz]e|present|deliver|save)\\b';
  const clauses=s.split(rx(`\\s*,\\s*(?:and\\s+)?(?:then\\s+)?(?=${verbs})|\\s+(?:and\\s+)?then\\s+(?=${verbs})|\\s+and\\s+(?=${verbs})`,'i')).map(c=>c.trim()).filter(Boolean);
  if(clauses.length<2)return null;
  const last=clauses.at(-1),format=formatOf(last);
  if(!DELIVER_VERB.test(last)||!format)return null;
  const work=clauses.slice(0,-1);
  if(!work.every(c=>RESEARCH_VERB.test(c)))return null;
  // The person's own files are another workflow (folder brief); this one reads public sources.
  if(work.some(c=>/\b(?:my|our|these|the) (?:project )?(?:documents|files|folders?|notes|emails?|inbox)\b/i.test(c)))return null;
  let items=[],compare=false;const streams=[];
  for(const c of work){
    const [,verb,rest]=/^(research|look into|investigate|analy[sz]e|study|compare|evaluate|explore|find out about|read up on)\s+(.+)$/i.exec(c);
    const topic=clean(rest.replace(/\s+(?:by|on|across|for) (?:features?|prices?|pricing|cost|limitations?|pros and cons|strengths?)(?:[ ,]+(?:and )?(?:features?|prices?|pricing|cost|limitations?|pros and cons|strengths?))*$/i,''));
    if(/^compare$/i.test(verb)||/^evaluate$/i.test(verb))compare=true;
    if(VAGUE.test(topic)){
      if(!items.length&&!streams.length)return {type:'clarify',message:/competitor|market/i.test(topic)
        ?'Which product or market? For example “Research the competitors of Notion, analyze the note-taking app market, and prepare a presentation”.'
        :'Which options should I research? Name them, for example “Research Notion, Obsidian and Evernote, compare them, and prepare a document”.',clarification:{kind:'command'},source:'workstreams'};
      continue;}
    const parts=splitItems(topic);
    if(parts.length>1){items=parts;compare=true;for(const p of parts)streams.push(p);}else streams.push(parts[0]);
  }
  const unique=[...new Map(streams.map(t=>[t.toLowerCase(),t])).values()];
  if(!unique.length)return {type:'clarify',message:'What should I research? For example “Research Notion and Obsidian, compare them, and prepare a document”.',clarification:{kind:'command'},source:'workstreams'};
  if(unique.length>MAX_STREAMS)return {type:'clarify',message:`I can run up to ${MAX_STREAMS} research workstreams at once. Name ${MAX_STREAMS} or fewer.`,clarification:{kind:'command'},source:'workstreams'};
  if(unique.some(t=>t.length>120))return {type:'clarify',message:'Give each topic in up to about 15 words.',clarification:{kind:'command'},source:'workstreams'};
  // One topic into a report is the cited research report (Documents › Talby reports).
  if(unique.length===1&&!compare&&/\breport\b/i.test(last)&&!/\b(?:word|docx|document|presentation|slides|deck|spreadsheet|excel)\b/i.test(last))return null;
  const aspects=/\b(?:by|on|across) ((?:features?|prices?|pricing|cost|limitations?|pros and cons|strengths?)(?:[ ,]+(?:and )?(?:features?|prices?|pricing|cost|limitations?|pros and cons|strengths?))*)/i.exec(s)?.[1]||'';
  return validateWorkstreams({type:'workstreams',streams:unique,compare:compare||unique.length>1&&items.length>1,format,parallel,aspects:aspects.trim()});
}
function validateWorkstreams(step){
  if(!step||step.type!=='workstreams')return null;
  if(!Array.isArray(step.streams)||!step.streams.length||step.streams.length>MAX_STREAMS||step.streams.some(t=>typeof t!=='string'||!t.trim()||t.length>120||/[\x00-\x1f]/.test(t)))throw new Error(`Give 1 to ${MAX_STREAMS} research topics of up to 120 characters.`);
  if(!Object.hasOwn(FORMAT_NAME,step.format))throw new Error('Choose a Word, PowerPoint or Excel file.');
  const aspects=typeof step.aspects==='string'?step.aspects.trim().slice(0,80):'';
  return {type:'workstreams',streams:step.streams.map(t=>t.trim()),compare:step.compare===true,format:step.format,parallel:step.parallel===true,...(aspects?{aspects}:{})};
}
const listWords=a=>a.length<=1?a.join(''):a.slice(0,-1).join(', ')+' and '+a.at(-1);

// The single AI request: every workstream's numbered sources, and a shape Talby can turn into the file.
function workstreamPrompt(a,groups){
  const subject=a.compare?`a comparison of ${listWords(a.streams)}${a.aspects?` by ${a.aspects}`:''}`:listWords(a.streams);
  const sources=groups.map(g=>`Workstream: ${g.topic}\n`+(g.sources.length?g.sources.map(s=>`[${s.n}] ${s.title}\n${s.extract}`).join('\n\n'):'(no sources found)')).join('\n\n');
  const shape={
    docx:`Write a well-structured document: ${subject}. Use Markdown: one "# " title, then a "## " section for each workstream (${groups.map(g=>g.topic).join('; ')})${a.compare?', then "## Comparison" with a Markdown table (one row per option) and "## Recommendation"':', then "## Summary"'}.`,
    pptx:`Write a presentation: ${subject}. Use Markdown: one "# " deck title, then one or two "## " slides for each workstream (${groups.map(g=>g.topic).join('; ')})${a.compare?', a "## Comparison" slide and a "## Recommendation" slide':' and a "## Summary" slide'}, each with 3 to 5 short bullet points.`,
    xlsx:`Create spreadsheet data: ${subject}. Reply with one Markdown table: one row per ${a.compare?'option':'workstream'}, a first column naming it, then 3 to 6 columns of key facts${a.aspects?` (${a.aspects})`:''}, and a last column "Sources" with the [n] numbers used.`,
  }[a.format];
  return `${shape} Use only the numbered sources below and cite them like [1] after each fact${a.format==='xlsx'?' (in the Sources column)':''}. If the sources don't cover something, say "not in the sources". Don't invent prices, dates or numbers. Don't add a source list; it is added for you. Reply with the ${a.format==='pptx'?'slides':a.format==='xlsx'?'table':'document'} only.\n\nSources:\n${sources}`;
}
function sourceSection(groups,format){
  const all=groups.flatMap(g=>g.sources);if(!all.length)return '';
  if(format==='xlsx')return '\n\n## Sources\n\n| # | Source | Link |\n|---|---|---|\n'+all.map(s=>`| ${s.n} | ${s.title.replace(/\|/g,'/')} | ${s.url} |`).join('\n');
  return '\n\n## Sources\n\n'+all.map(s=>(format==='pptx'?'- ':`${s.n}. `)+`[${s.n}] ${s.title} — ${s.url}`).join('\n');
}

// deps: {fetch, ask(prompt,{signal})->string|null, save(deliver,answer,signal)->line, progress(text), signal, now()}
async function runWorkstreams(action,{fetch:fetchFn,ask,save,progress=()=>{},onTopic=()=>{},signal,now=()=>Date.now()}={}){
  const a=validateWorkstreams(action);
  const personal=a.streams.find(t=>personalReason(t));
  if(personal)throw Object.assign(new Error(`“${personal}” looks personal, so Talby won’t send it to Wikipedia or an AI. Ask about public topics instead.`),{notStarted:true,code:'personal'});
  const steps=[];const begun=now();
  progress(`Step 1 of 3: reading sources for ${listWords(a.streams)}…`);
  // Every workstream's sources at the same time; one that fails doesn't stop the others.
  signal?.throwIfAborted();
  let completed=0;
  const found=await Promise.all(a.streams.map(async topic=>{
    let sources=[],failed=false;
    try{sources=await findSources(topic,{fetch:fetchFn,signal,limit:SOURCES_PER_STREAM,chars:SOURCE_CHARS});}
    catch(error){if(signal?.aborted)throw error;failed=true;}
    signal?.throwIfAborted();
    onTopic({topic,completed:++completed,total:a.streams.length,count:sources.length,failed});
    return {topic,sources,error:failed};
  }));
  signal?.throwIfAborted();
  let n=0;const groups=found.map(g=>({...g,sources:g.sources.map(s=>({...s,n:++n}))}));
  const total=n,empty=groups.filter(g=>!g.sources.length).map(g=>g.topic);
  if(!total)throw Object.assign(new Error(groups.some(g=>g.error)?'Wikipedia did not answer, so no workstream could start. Check the internet connection and try again.':`Wikipedia has no article for ${listWords(a.streams.map(t=>`“${t}”`))}. Try simpler names.`),{notStarted:true,code:'no-sources'});
  steps.push(`Read ${total} ${total===1?'source':'sources'} for ${a.streams.length} ${a.streams.length===1?'workstream':'workstreams'} at the same time (${((now()-begun)/1000).toFixed(1)} s)${empty.length?`; nothing found for ${listWords(empty.map(t=>`“${t}”`))}`:''}`);
  progress(`Step 2 of 3: writing the ${a.compare?'comparison':FORMAT_NAME[a.format]} with your AI…`);
  let written=null;
  try{written=await ask(workstreamPrompt(a,groups),{signal});}catch(error){if(signal?.aborted)throw error;written=null;}
  if(typeof written!=='string'||!written.trim())throw Object.assign(new Error(`The sources are ready, but writing the ${FORMAT_NAME[a.format]} needs AI and none answered. Turn on on-device AI or connect free AI, then ask again.`),{notStarted:true,code:'no-ai'});
  signal?.throwIfAborted();
  const references=Array.from(written.matchAll(/\[(\d+)\]/g),m=>Number(m[1]));
  if(references.some(id=>id<1||id>total))throw Object.assign(
    new Error('The draft cites a source outside the research results. Nothing was saved. Try the research again.'),{code:'unknown-citation'});
  const cited=references.length>0;
  steps.push(`Wrote the ${a.compare?'comparison':'content'}${cited?' with citations':''}`);
  progress(`Step 3 of 3: saving the ${FORMAT_NAME[a.format]}…`);
  const gap=empty.length?'\n\n## Coverage\n\nNo sources were available for '+listWords(empty)+'.':'';
  const content=written.trim()+gap+sourceSection(groups,a.format);
  signal?.throwIfAborted();
  const saved=await save({format:a.format,topic:a.compare?`Comparison of ${listWords(a.streams)}`:listWords(a.streams)},content,signal);
  const ok=/^Saved as /.test(saved);
  steps.push(ok?saved.replace(/\.$/,'')+', read back to confirm':saved);
  return {message:`${ok?'Done':'Stopped at step 3'}: ${steps.length} steps.\n${steps.map((s,i)=>`${i+1}. ${s}`).join('\n')}\n\n${content}`,kind:'research',evidence:{state:ok?'verified':'partial',method:'file-read-back'}};
}
module.exports={parseWorkstreams,validateWorkstreams,workstreamPrompt,runWorkstreams,MAX_STREAMS};
