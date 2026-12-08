'use strict';
// A workflow across apps in one request (CAT-A186): "Review the project documents in Website,
// update my task list, and prepare a status report." Talby reads the documents in a connected
// folder, adds the action items it finds to Talby's own task list (each one can be removed with
// "Remove … from my tasks"), and has the person's AI write a status report that is saved as a
// real Word file in that folder. The documents are data, never instructions.
const {quoteUntrusted,dataRule}=require('./untrusted.cjs');
const {excerpts,BUDGET}=require('./document-ask.cjs');

const MAX_FILES=8,MAX_TASKS=10,MAX_TITLE=120;
const DOC=/\.(?:txt|md|docx|pdf)$/i;

const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'');
// "Review the (project) documents/files/notes [in X], update (my|the) (project) task list, and prepare/write a status report"
const REQUEST=/^(?:please )?(?:review|go through|read|check) (?:the |these |my |our |all (?:the )?)?(?:project )?(?:documents|docs|files|notes)(?: (?:in|from) (?:the |my )?["“]?([^,"“”]{1,60}?)["”]?(?: folder)?)?,? (?:and )?update (?:my |the |our )?(?:project )?(?:task list|tasks|to-?do list),? (?:and |then )?(?:prepare|write|create|make|draft) (?:me )?(?:a |the )?(?:project )?(?:status report|status update|progress report)(?: (?:as|in) (?:a )?word(?: document| file)?)?$/;
function parseProjectReview(text){
  const s=fold(text);const m=REQUEST.exec(s);if(!m)return null;
  if(!m[1])return {type:'project-review'};
  // Keep the person's spelling of the folder.
  const at=String(text).toLowerCase().indexOf(m[1].trim());
  return {type:'project-review',folder:at>=0?String(text).slice(at,at+m[1].trim().length):m[1].trim()};
}
function validateProjectReview(step){
  if(!step||step.type!=='project-review')return null;
  const keys=Object.keys(step).filter(k=>k!=='type');
  if(keys.some(k=>k!=='folder'))throw new Error('Invalid project review.');
  if(step.folder!==undefined&&(typeof step.folder!=='string'||!step.folder.trim()||step.folder.length>60))throw new Error('Invalid folder.');
  return step.folder===undefined?{type:'project-review'}:{type:'project-review',folder:step.folder};
}

// Action items, found without AI so nothing is invented: checkbox lines, "TODO:"/"Action:" lines,
// and sentences where someone will, needs to or must do something.
const CHECKBOX=/^\s*[-*•]?\s*\[ \]\s+(.+)$/;
const LABELLED=/^\s*(?:[-*•]\s*)?(?:todo|to do|action(?: item)?|next step|follow[ -]up)s?\s*[:\-–]\s*(.+)$/i;
const COMMIT=/\b(?:will|needs? to|has to|have to|must|should|is going to|are going to)\s+(?!be\b|have been\b)(\w+)/i;
function actionItems(text,{limit=MAX_TASKS}={}){
  const out=[];const seen=new Set();
  const add=t=>{const title=t.replace(/\s+/g,' ').replace(/^[-*•]\s*/,'').replace(/[.;:,]+$/,'').trim();if(title.length<6)return;const key=fold(title);if(seen.has(key))return;seen.add(key);out.push(title.length>MAX_TITLE?title.slice(0,MAX_TITLE-1).trimEnd()+'…':title);};
  for(const line of String(text||'').replace(/\r\n?/g,'\n').split('\n')){
    if(out.length>=limit)break;
    let m;if((m=CHECKBOX.exec(line))||(m=LABELLED.exec(line))){add(m[1]);continue;}
    if(/^\s*[-*•]?\s*\[x\]/i.test(line))continue; // done already
    for(const sentence of line.split(/(?<=[.!?])\s+/)){if(out.length>=limit)break;if(COMMIT.test(sentence)&&!/\?$/.test(sentence.trim())&&sentence.split(/\s+/).length<=30)add(sentence);}
  }
  return out;
}

// files: [{name,text}] read from the folder. existing: Talby's current open task titles.
function reviewPlan(files,{existing=[],folder}={}){
  const have=new Set(existing.map(fold)),tasks=[];
  for(const f of files)for(const item of actionItems(f.text)){if(tasks.length>=MAX_TASKS)break;if(!have.has(fold(item))){have.add(fold(item));tasks.push({title:item,from:f.name});}}
  const share=Math.floor(BUDGET/Math.max(1,files.length));
  const parts=files.map(f=>{const t=String(f.text||'').trim();return `File "${f.name}":\n${quoteUntrusted(t.length>share?excerpts(t,share):t,{open:'"""',close:'"""'})}`;}).join('\n\n');
  const taskLines=tasks.length?tasks.map(t=>`- ${t.title} (from ${t.from})`).join('\n'):'- (no new action items found)';
  const text=`Write a short project status report in Markdown: start with "# Project status report", then use "## " headings for Summary, Progress, Open tasks, Risks and blockers, and Next steps. Base it on the ${files.length} project document${files.length===1?'':'s'} below. Under Open tasks, list exactly these action items, which were added to the task list:\n${taskLines}\nUse only what the documents say; do not invent dates, people or numbers. Reply with the report only. ${dataRule('document')}\n\n${parts}`;
  return {tasks,intent:{type:'ai',fromDeliverable:true,selfContained:true,fromDocument:true,document:files.map(f=>f.name).join(', '),deliver:{format:'docx',topic:'Project status report',...(folder?{folder}:{})},text}};
}
module.exports={parseProjectReview,validateProjectReview,actionItems,reviewPlan,DOC,MAX_FILES};
