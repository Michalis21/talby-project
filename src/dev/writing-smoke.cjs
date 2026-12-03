'use strict';
// Writing and deliverables with the exact on-device model Talby ships, in the real app on a fresh
// Windows profile (TALBY_SMOKE_AI_SUITE). Each check goes through the ordinary command path and,
// for files, reads the saved Word, PowerPoint or Excel file back from disk.
const fs=require('node:fs'),path=require('node:path');
const {extractDocumentText}=require('../core/document-text.cjs');
const {readZip,entryData}=require('../core/zip.cjs');

module.exports=async function writingSmoke({command,currentChat,clipboard,settings,profile,assert}){
  const ask=async(request,copied)=>{
    if(copied!==undefined)clipboard.writeText(copied);
    const begun=performance.now();let error='';
    try{await command(request);}catch(e){error=String(e?.message||e);}
    const reply=currentChat().messages.at(-1)||{};
    return {text:error||String(reply.text||''),local:!error&&reply.kind==='ai-local',s:((performance.now()-begun)/1000).toFixed(1)};
  };
  const flat=t=>t.replace(/\s+/g,' ');
  const show=(r,n)=>` · ${r.s} s · ${r.text.length} chars · ${flat(r.text).slice(0,n)}`;
  const check=(label,r,ok)=>assert(label+show(r,ok?110:400)+(r.local?'':' · not on-device'),ok);
  const lines=(t,re)=>(t.match(re)||[]).length;
  const LIST=/^\s*(?:[-•*]|\d+[.)]|#+)\s+\S/gm;
  // The file named in "Saved as <name>." (smoke runs save into the profile's smoke-documents folder).
  const savedFile=(r,ext)=>{const m=new RegExp(`Saved as ([^\\n]+?\\${ext})`).exec(r.text);if(!m)return null;const file=path.join(profile,'smoke-documents',m[1]);return fs.existsSync(file)?file:null;};
  const zipText=(file,re)=>{const bytes=fs.readFileSync(file);return readZip(bytes).filter(e=>re.test(e.name)).map(e=>entryData(bytes,e).toString('utf8'));};

  // CAT-A111: a writing style saved from copied text, kept only as a short description.
  const sample='Hiya team! Quick one from me: the café rota is sorted for next week, cheers to everyone who swapped shifts. Shout if anything looks off and I will fix it sharpish. Ta very much, and have a lovely weekend, all of you. Marigold';
  let r=await ask('Save what I copied as my writing style.',sample);
  const style=settings().writingStyle;
  check('“Save what I copied as my writing style” keeps a short description, never the sample (CAT-A111)',r,
    r.local&&/^Saved your writing style from \d+ words/.test(r.text)&&typeof style?.text==='string'&&style.text.length>=20&&style.text.length<=400&&!style.text.includes('café rota')&&!/Marigold/.test(style.text));
  r=await ask('Forget my writing style.');
  assert('“Forget my writing style” removes it · '+flat(r.text).slice(0,90),!settings().writingStyle&&/forgotten|forgot/i.test(r.text));

  // Messages and announcements drafted in the chat, never sent.
  r=await ask('Draft an email asking for an update on the invoice.');
  check('“Draft an email asking for an update on the invoice” drafts the email (CAT-A155)',r,r.local&&/invoice/i.test(r.text)&&/\b(?:dear|hi|hello)\b/i.test(r.text));
  r=await ask('Write an announcement for this project update: version 2 ships on Monday with offline mode.');
  check('“Write an announcement for this project update” keeps the facts (CAT-A161)',r,r.local&&/version 2|v2\b/i.test(r.text)&&/offline/i.test(r.text)&&/monday/i.test(r.text));
  r=await ask('Prepare a message for the project channel saying the build is fixed.');
  check('“Prepare a message for the project channel” drafts a short channel message (CAT-A162)',r,r.local&&/build/i.test(r.text)&&/fix/i.test(r.text)&&r.text.length<700);

  // Plans and roadmaps.
  r=await ask('Create a realistic plan for next week.');
  check('“Create a realistic plan for next week” spreads the saved tasks over the weekdays (CAT-A149)',r,r.local&&/Talby design/i.test(r.text)&&/\b(?:mon|tue|wed|thu|fri)(?:day|sday|nesday|rsday)?\b/i.test(r.text));
  r=await ask('Create a roadmap for this project: a mobile app for booking tennis courts, launching in six months.');
  check('“Create a roadmap for this project” returns phased milestones (CAT-A182)',r,r.local&&/tennis|court/i.test(r.text)&&/launch/i.test(r.text)&&lines(r.text,LIST)>=4);
  r=await ask('Convert these notes into tasks, owners, milestones, and dependencies: Anna designs the app by May, Ben builds the backend after the design is done, launch in July.');
  check('“Convert these notes into tasks, owners, milestones, and dependencies” keeps every owner and the dependency (CAT-A183)',r,
    r.local&&/Anna/.test(r.text)&&/design/i.test(r.text)&&/Ben/.test(r.text)&&/backend/i.test(r.text)&&/July/.test(r.text)&&/depend|after|once|requires|blocked/i.test(r.text));

  // Real Office files, read back from disk.
  r=await ask('Create a polished document using these notes: kickoff on 3 March, budget 12,000 euros, Anna leads design.');
  let file=savedFile(r,'.docx'),text='';try{text=file?extractDocumentText('.docx',fs.readFileSync(file)):'';}catch{}
  check('“Create a polished document using these notes” saves a Word file with the notes in it (CAT-A176) · '+(file?path.basename(file):'no file'),r,
    r.local&&!!file&&/Anna/.test(text)&&/12[, .]?000/.test(text)&&/March/i.test(text));
  r=await ask('Make a presentation about solar power for homes.');
  file=savedFile(r,'.pptx');let slides=[];try{slides=file?zipText(file,/^ppt\/slides\/slide\d+\.xml$/):[];}catch{}
  check(`“Make a presentation about solar power for homes” saves a PowerPoint deck (CAT-A181) · ${file?path.basename(file):'no file'} · ${slides.length} slides`,r,
    r.local&&!!file&&slides.length>=4&&slides.some(x=>/solar/i.test(x)));
  r=await ask('Build a spreadsheet with working formulas and summary metrics for a monthly household budget.');
  file=savedFile(r,'.xlsx');let sheets=[];try{sheets=file?zipText(file,/^xl\/worksheets\/sheet\d+\.xml$/):[];}catch{}
  const formulas=sheets.join('').match(/<f>[A-Z]+\(/g)||[];
  check(`“Build a spreadsheet with working formulas and summary metrics” saves an .xlsx with real formulas (CAT-A178) · ${file?path.basename(file):'no file'} · ${formulas.length} formulas`,r,
    r.local&&!!file&&formulas.length>=2);

  // Several steps in one request: sources for every workstream read at the same time, then one cited file (CAT-A187, CAT-A188).
  r=await ask('Research Notion and Obsidian, compare them, and prepare the final information in a document.');
  file=savedFile(r,'.docx');text='';try{text=file?extractDocumentText('.docx',fs.readFileSync(file)):'';}catch{}
  check(`“Research Notion and Obsidian, compare them, and prepare the final information in a document” runs every step into one cited Word file (CAT-A187) · ${file?path.basename(file):'no file'}`,{...r,local:true},
    /^Done: 3 steps\./.test(r.text)&&!!file&&/Notion/.test(text)&&/Obsidian/.test(text)&&/https:\/\/[a-z]{2,3}\.wikipedia\.org\//.test(text));
  r=await ask('Research the competitors of Notion, analyze the note-taking app market, and prepare the presentation as separate workstreams.');
  file=savedFile(r,'.pptx');slides=[];try{slides=file?zipText(file,/^ppt\/slides\/slide\d+\.xml$/):[];}catch{}
  check(`“Research the competitors of Notion, analyze the note-taking app market, and prepare the presentation as separate workstreams” reads both workstreams at once into one deck (CAT-A188) · ${file?path.basename(file):'no file'} · ${slides.length} slides`,{...r,local:true},
    /at the same time/.test(r.text)&&/2 workstreams/.test(r.text)&&!!file&&slides.length>=4);
};
