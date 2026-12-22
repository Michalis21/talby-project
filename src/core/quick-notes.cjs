'use strict';
// Quick notes: "Note that I need to finish the physics assignment" is saved at once, with
// no file picker, as one dated line in Documents\Talby notes.md, a plain file the person
// owns and can open anywhere. Each save is read back before Talby says it is saved.
// "Show my notes" reads the newest ones back; "Open my notes" opens the file.
const path=require('node:path'),fsp=require('node:fs/promises');

const FILE_NAME='Talby notes.md';
const HEADER='# Talby notes\n\nNotes you asked Talby to keep. Newest at the bottom. You can edit this file freely.\n\n';
const LINE=/^- (\d{4}-\d{2}-\d{2} \d{2}:\d{2}) · (.*)$/;
const two=n=>String(n).padStart(2,'0');
const stamp=d=>`${d.getFullYear()}-${two(d.getMonth()+1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
// One note is one line: line breaks become " / " so the file stays a simple list.
const oneLine=text=>String(text).replace(/\r\n?|\n/g,' / ').replace(/\s+/g,' ').trim();

function parseNotesCommand(s){
  if(typeof s!=='string')return null;
  s=s.replace(/[.!?;]+$/,'').trim();
  if(/^(?:what|which) notes do i have$|^what (?:did i|have i) (?:just )?(?:note|noted|note down|noted down|write down|wrote down|jot down|jotted down)$|^(?:what was|what(?:'s| is)) my (?:last|latest|newest|most recent) note$|^read (?:me )?back my (?:last|latest|newest|most recent) note$|^do i have any notes$|^(?:show|list|read|what are|what's in|whats in|tell me|go through)(?: me)?(?: all)? (?:my|the) (?:quick )?notes$|^(?:show|read|what(?:'s| is)|tell me)(?: me)?(?: my| the)? (?:last|latest|newest|most recent) (?:quick )?note$|^(?:my|the) notes$|^(?:δειξε|διαβασε)(?: μου)? (?:τις )?σημειωσεις(?: μου)?$|^(?:οι )?σημειωσεις μου$/.test(s))return {type:'notes',op:'list'};
  {const m=/^what (?:did i|have i) (?:note|noted|write down|wrote down|jot down|jotted down) (?:about|on|regarding) (.{2,60})$/.exec(s)||/^(?:search|find|look (?:up|through)|look for|check) (?:my |the )?(?:quick )?notes (?:for|about|on|mentioning|with) (.{2,60})$/.exec(s);if(m)return {type:'notes',op:'search',query:m[1].replace(/^(?:the|a|an) /i,'').trim()};}
  if(/^open (?:my|the) (?:quick )?notes(?: file)?$|^ανοιξε (?:τις )?σημειωσεις(?: μου)?$/.test(s))return {type:'notes',op:'open'};
  return null;
}
function validateNotesStep(step){
  if(!step||step.type!=='notes')return null;
  if(!['list','open','search'].includes(step.op)||Object.keys(step).some(k=>!['type','op','query'].includes(k)))throw new Error('Choose to show, search or open your notes.');
  if(step.op==='search'){if(typeof step.query!=='string'||!step.query.trim()||step.query.length>80)throw new Error('What should I look for in your notes?');return {type:'notes',op:'search',query:step.query.trim()};}
  if(step.query!==undefined)throw new Error('Only a note search takes words to look for.');
  return {type:'notes',op:step.op};
}

async function appendNote(file,text,{now=new Date(),fs=fsp}={}){
  const body=oneLine(text);
  if(!body)throw Object.assign(new Error('What would you like to note?'),{notStarted:true});
  if(body.length>4000)throw Object.assign(new Error('That note is too long for a quick note. Try “Save a note as a file”, or split it.'),{notStarted:true});
  await fs.mkdir(path.dirname(file),{recursive:true});
  let existing='';try{existing=await fs.readFile(file,'utf8');}catch(error){if(error.code!=='ENOENT')throw error;}
  const line=`- ${stamp(now)} · ${body}\n`;
  const prefix=!existing?HEADER:existing.endsWith('\n')?'':'\n';
  await fs.appendFile(file,prefix+line,'utf8');
  const back=await fs.readFile(file,'utf8');
  if(!back.endsWith(line))throw Object.assign(new Error('The note could not be verified. Nothing else was changed.'),{mayHaveRun:true});
  return {line:line.trim(),text:body};
}
async function readNotes(file,{limit=10,fs=fsp}={}){
  let text='';try{text=await fs.readFile(file,'utf8');}catch(error){if(error.code==='ENOENT')return {notes:[],total:0};throw error;}
  const notes=text.split(/\r?\n/).map(l=>l.match(LINE)).filter(Boolean).map(m=>({when:m[1],text:m[2]}));
  return {notes:notes.slice(-limit),total:notes.length};
}

// deps: {file, openPath(file), now, fs}
async function runQuickNote(text,{file,now,fs=fsp}={}){
  const saved=await appendNote(file,text,{now,fs});
  return {message:`Noted: “${saved.text}”. It’s in Documents › ${path.basename(file)}.`,kind:'note',saved:true,committed:true,
    commitMessage:'The note was saved before cancellation completed.',preview:{text:saved.text.slice(0,6000),truncated:saved.text.length>6000},evidence:{state:'verified',method:'file-read-back'}};
}
async function runNotes(action,{file,openPath,fs=fsp}={}){
  const a=validateNotesStep(action);
  if(a.op==='open'){
    try{await fs.access(file);}catch{return {message:'You have no notes yet. Say “Note that …” to start.',kind:'note',evidence:{state:'unchanged',method:'file-read-back'}};}
    if(typeof openPath!=='function')throw new Error('Opening files is unavailable.');
    const problem=await openPath(file);if(problem)throw new Error('Windows could not open your notes: '+problem);
    return {message:`Opened ${path.basename(file)}.`,kind:'note',evidence:{state:'handoff',method:'shell-open-file'}};
  }
  if(a.op==='search'){
    const all=await readNotes(file,{fs,limit:Infinity});const q=a.query.toLowerCase();
    const hits=all.notes.filter(n=>n.text.toLowerCase().includes(q));
    if(!all.total)return {message:'You have no notes yet. Say “Note that …” to start.',kind:'note',evidence:{state:'unchanged',method:'file-read-back'}};
    if(!hits.length)return {message:`No note mentions “${a.query}”. You have ${all.total} note${all.total===1?'':'s'}; say “Show my notes” to read the newest.`,kind:'note',evidence:{state:'unchanged',method:'file-read-back'}};
    const shown=hits.slice(-8);
    return {message:`${hits.length} note${hits.length===1?'':'s'} mention${hits.length===1?'s':''} “${a.query}”${hits.length>shown.length?` (newest ${shown.length})`:''}:\n`+shown.map((n,i)=>`${i+1}. ${n.text} (${n.when})`).join('\n'),kind:'note',evidence:{state:'verified',method:'file-read-back'}};
  }
  const {notes,total}=await readNotes(file,{fs});
  if(!total)return {message:'You have no notes yet. Say “Note that …” to start.',kind:'note',evidence:{state:'unchanged',method:'file-read-back'}};
  const list=notes.map((n,i)=>`${i+1}. ${n.text} (${n.when})`).join('\n');
  return {message:(total>notes.length?`Your ${notes.length} newest notes of ${total}:\n`:`Your notes:\n`)+list,kind:'note',evidence:{state:'verified',method:'file-read-back'}};
}

module.exports={FILE_NAME,parseNotesCommand,validateNotesStep,appendNote,readNotes,runQuickNote,runNotes,oneLine};
